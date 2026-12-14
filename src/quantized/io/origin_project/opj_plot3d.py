"""An ``.opj`` plot Origin draws in 3D is named, not taken for a missing column (F-1080).

Plot type 242 (byte 76 of the curve anchor, ``opj_curves._PLOT_TYPE_OFF``) is a 3D colour-map
surface: Origin 2026b exports ``3dband-origin.opj`` Graph1 / 2 / 4 / 5 / 6 as a perspective
surface with a Z axis and a colour scale, over a loose dataset it lists as ``[??]!30band_2_`` /
``[??]!31band`` (a book that is not in the file: 576 or 3,136 points per plot, COM read-back
``empty_pages_oracle.py``). quantized has no 3D renderer, and the same grid drawn as a flat
colour map is another picture (no perspective, no Z axis), so the plot is left out. Before F-1080
its reason was ``column_not_resolved``, which said the data was missing; it is the drawing that is.
"""

from __future__ import annotations

__all__ = ["PLOT_3D_NOT_DRAWN", "plot_3d_reason"]

PLOT_3D_NOT_DRAWN = "plot_3d_not_drawn"
_PLOT_TYPE_OFF = 76  # opj_curves._PLOT_TYPE_OFF (kept here so this module imports nothing)
_SURFACE_3D = frozenset({242})  # COM plot_type of the 3dband surfaces, exported as 3D pictures


def plot_3d_reason(record: bytes) -> str:
    """``"plot_3d_not_drawn"`` for a curve record whose plot type is a 3D surface, else ``""``."""
    if len(record) > _PLOT_TYPE_OFF and record[_PLOT_TYPE_OFF] in _SURFACE_3D:
        return PLOT_3D_NOT_DRAWN
    return ""
