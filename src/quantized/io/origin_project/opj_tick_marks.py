"""An ``.opj`` layer's tick-mark styles (``layer.x|y.ticks``, F-1067), its opposite sides and minor
counts (F-1110, F-1111) and the axis lines it draws (``layer.x|y.showAxes``, F-1527, with the frame
and the opposite lines, F-1531): see :mod:`tick_marks`, :mod:`tick_extras`, :mod:`opju_axis_lines`
and :mod:`layer_frame_lines`."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.layer_frame_lines import with_box_lines
from quantized.io.origin_project.opj_tick_labels import opj_axis_records
from quantized.io.origin_project.opju_axis_lines import axis_lines_of_records
from quantized.io.origin_project.tick_extras import tick_extras_of_records
from quantized.io.origin_project.tick_marks import tick_marks_of_records

__all__ = ["opj_axis_look", "opj_tick_marks"]


def opj_tick_marks(
    blocks: Sequence[tuple[int, bytes]], start: int, end: int
) -> dict[str, dict[str, dict[str, str]]]:
    """``{"tick_marks": {...}}`` for a layer's ``blocks[start:end]``, or ``{}``."""
    return tick_marks_of_records(opj_axis_records(blocks, start, end))


def opj_axis_look(
    blocks: Sequence[tuple[int, bytes]], start: int, end: int, layer: bytes
) -> dict[str, Any]:
    """``tick_marks``, ``tick_sides``, ``minor_ticks`` and ``axis_sides`` of a layer (each key only
    when it has something to say); ``layer`` is the layer's own block."""
    recs = opj_axis_records(blocks, start, end)
    look = {
        **tick_marks_of_records(recs),
        **axis_lines_of_records(recs),
        **tick_extras_of_records(recs, layer),
    }
    return with_box_lines(look, layer)
