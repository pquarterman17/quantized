"""An ``.opj`` layer's tick-mark styles (``layer.x|y.ticks``, F-1067): see :mod:`tick_marks`."""

from __future__ import annotations

from collections.abc import Sequence

from quantized.io.origin_project.opj_tick_labels import opj_axis_records
from quantized.io.origin_project.tick_extras import tick_extras_of_records
from quantized.io.origin_project.tick_marks import tick_marks_of_records

__all__ = ["opj_tick_extras", "opj_tick_marks"]


def opj_tick_marks(
    blocks: Sequence[tuple[int, bytes]], start: int, end: int
) -> dict[str, dict[str, dict[str, str]]]:
    """``{"tick_marks": {...}}`` for a layer's ``blocks[start:end]``, or ``{}``."""
    return tick_marks_of_records(opj_axis_records(blocks, start, end))


def opj_tick_extras(
    blocks: Sequence[tuple[int, bytes]], start: int, end: int, layer: bytes
) -> dict[str, object]:
    """``{"tick_sides": ..., "minor_ticks": ...}`` for a layer (F-1110, F-1111), or ``{}``."""
    return tick_extras_of_records(opj_axis_records(blocks, start, end), layer)
