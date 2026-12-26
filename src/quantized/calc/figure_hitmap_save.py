"""The preview's picture and the layout its click targets are measured on.

``savefig_bytes`` fits the legend, titles and notes to the page before it writes. A draw made
before that is not neutral (a legend placed by hand is fitted from the names as last wrapped), so
a preview that measured first showed another figure than the file, and its targets lay where the
objects had stood before the fit. Here the figure is saved first, exactly as an export saves it,
and measured as it was written.
"""

from __future__ import annotations

import base64
from typing import Any

from quantized.calc.figure_render import check_raster_size, savefig_bytes

__all__ = ["saved_and_drawn"]


def saved_and_drawn(fig: Any, dpi: int, **face: Any) -> tuple[str, Any, int, int]:
    """The PNG an export of ``fig`` at ``dpi`` writes (base64), then the renderer and the size in
    pixels of the same figure drawn as it was written. ``face``: ``savefig``'s ``transparent``."""
    w_in, h_in = fig.get_size_inches()
    check_raster_size(w_in, h_in, dpi)
    png = savefig_bytes(fig, "png", dpi=dpi, **face)
    fig.set_dpi(dpi)
    fig.canvas.draw()
    width, height = fig.canvas.get_width_height()
    return base64.b64encode(png).decode("ascii"), fig.canvas.get_renderer(), int(width), int(height)
