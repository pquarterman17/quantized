"""The scale type of a layer on the figure wire (ledger F-831).

``x_scale_type`` / ``y_scale_type`` carry Origin's scale type (``opju_scale_type``) for an axis
whose type is not linear / log10 AND which the app draws (``DRAWN``). A type the app cannot draw
(offset reciprocal needs a constant the file does not hold, Weibull, and the unnamed 11 to 14) is
not sent: the axis keeps ``x_log`` / ``y_log`` as before and the figure says
``axis_scale_not_drawn`` (``["y offset_reciprocal"]``), a fidelity omission.

Objects placed by a fraction of the axis (text marks, legend, drawn shapes) were converted to
DATA coordinates with a linear / log10 map, which is wrong on probability, probit, reciprocal and
logit axes. On such a layer they are left out (``scale_marks_not_drawn`` counts them): never
drawn at a position that is not proven.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opju_scale_type import LOG_TYPES, SCALE_NAMES

__all__ = ["DRAWN", "NOT_DRAWN_KEY", "UNPLACED_KEY", "with_scale_types"]

DRAWN = frozenset({3, 4, 5, 7, 8, 9})  # probability, probit, reciprocal, logit, ln, log2
_NONUNIFORM = frozenset({3, 4, 5, 7})  # neither linear nor logarithmic in the value
SHAPES_KEY, REFUSED_KEY = "drawn_shapes", "drawn_shapes_refused"  # opju_drawn_shapes
NOT_DRAWN_KEY = "axis_scale_not_drawn"
UNPLACED_KEY = "scale_marks_not_drawn"


def with_scale_types(fig: dict[str, Any], types: dict[str, int]) -> dict[str, Any]:
    """``fig`` with the layer's scale types applied (see the module docstring); ``fig`` itself
    when ``types`` is empty, so a linear / log10 layer is byte-for-byte what it was."""
    if not types:
        return fig
    not_drawn: list[str] = []
    for axis, code in types.items():
        if code in DRAWN:
            fig[f"{axis}_scale_type"] = SCALE_NAMES[code]
            fig[f"{axis}_log"] = code in LOG_TYPES
        else:
            not_drawn.append(f"{axis} {SCALE_NAMES[code]}")
            fig[f"{axis}_log"] = False  # never the decade heuristic on a typed axis
    if not_drawn:
        fig[NOT_DRAWN_KEY] = not_drawn
    if _NONUNIFORM & set(types.values()):
        left_out = len(fig.get("annotation_marks") or []) + len(fig.get(SHAPES_KEY) or [])
        left_out += len(fig.get("region_shades") or [])  # .opj Rect* bands
        left_out += 1 if fig.get("legend_pos") else 0
        fig["annotation_marks"] = []
        if "region_shades" in fig:
            fig["region_shades"] = []
        fig.pop(SHAPES_KEY, None)
        fig.pop(REFUSED_KEY, None)
        fig["legend_pos"] = None
        if left_out:
            fig[UNPLACED_KEY] = left_out
    return fig
