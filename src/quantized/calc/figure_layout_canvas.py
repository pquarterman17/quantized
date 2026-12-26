"""A canvas whose ``draw()`` places everything and paints nothing.

Fitting a figure means drawing it several times to learn where its text ended up; the marks painted
on the way are thrown away. :class:`LayoutCanvas` runs the same draw with the painting left out.
Writing a raster paints as always: matplotlib's PNG and TIFF writers call the painting ``draw`` of
their base class, and a vector file has a canvas of its own.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from matplotlib.backends.backend_agg import FigureCanvasAgg

__all__ = ["LayoutCanvas"]


class LayoutCanvas(FigureCanvasAgg):
    """:class:`FigureCanvasAgg`, its ``draw()`` for measuring only."""

    def draw(self) -> None:
        self.figure.draw_without_rendering()
