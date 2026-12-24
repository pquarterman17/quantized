"""A plot Origin draws in 3D is named, not taken for a missing column (F-1080) or a flat one.

Plot type 242 (byte 76 of the curve anchor, ``opj_curves._PLOT_TYPE_OFF``) is a 3D colour-map
surface: Origin 2026b exports ``3dband-origin.opj`` Graph1 / 2 / 4 / 5 / 6 as a perspective
surface with a Z axis and a colour scale, over a loose dataset it lists as ``[??]!30band_2_`` /
``[??]!31band`` (a book that is not in the file: 576 or 3,136 points per plot, COM read-back
``empty_pages_oracle.py``). quantized has no 3D renderer, and the same grid drawn as a flat
colour map is another picture (no perspective, no Z axis), so the plot is left out. Before F-1080
its reason was ``column_not_resolved``, which said the data was missing; it is the drawing that is.

Plot type 240 is a 3D scatter or line (F-1537, ``IDM_PLOT_3D_LINE`` in Origin's ``oPlotIDs.h``;
``.opju`` likelihood_profile Graph4). Its plotted column is the Z, so read as an XY plot it drew C
against B, a picture Origin does not have.
"""

from __future__ import annotations

__all__ = ["PLOT_3D_NOT_DRAWN", "plot_3d_reason", "z_column_read"]

PLOT_3D_NOT_DRAWN = "plot_3d_not_drawn"
_PLOT_TYPE_OFF = 76  # opj_curves._PLOT_TYPE_OFF (kept here so this module imports nothing)
_PLOTS_3D = frozenset({240, 242})  # COM plot_type of a 3D scatter and of the 3dband surfaces
_PLOTS_XY = frozenset({200, 201, 202})  # line, scatter, line + symbol


def plot_3d_reason(record: bytes) -> str:
    """``"plot_3d_not_drawn"`` for a curve record whose plot type is a 3D one, else ``""``."""
    if len(record) > _PLOT_TYPE_OFF and record[_PLOT_TYPE_OFF] in _PLOTS_3D:
        return PLOT_3D_NOT_DRAWN
    return ""


def z_column_read(record: bytes | None, x_id: int | None) -> bool:
    """Whether a plot of a Z-designated column is understood: a 3D one (left out by name), or a
    plain XY plot whose record names its X. Origin draws the latter like any other column
    (likelihood_profile Graph1 / Graph3: 8 plots, points equal to the stored cells, F-1537)."""
    if record is None or len(record) <= _PLOT_TYPE_OFF:
        return False
    kind = record[_PLOT_TYPE_OFF]
    return kind in _PLOTS_3D or (kind in _PLOTS_XY and bool(x_id))
