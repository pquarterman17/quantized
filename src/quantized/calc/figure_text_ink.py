"""Where the letters of a text really are: its ink, not its box (:class:`Ink`).

The box of a text holds the font's room above and below the letters. The "0" at the foot of a Y
axis and the "0" at the start of the X axis have boxes that overlap in the corner of nearly every
plot, and nobody sees anything touch. So a page is judged (``figure_page_judge``) by the pixels the
letters cover: a text is drawn alone, without its halo and its face, on a small canvas of its own.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import copy
from typing import Any

import numpy as np
from matplotlib.backends.backend_agg import RendererAgg
from matplotlib.text import Text
from numpy.typing import NDArray

__all__ = ["Box", "Ink"]

Box = tuple[float, float, float, float]  # x0, y0, x1, y1 in display px, y up

_DARK = 100  # of 255: paler pixels are the soft edge of a letter
_AIR = 3  # px of canvas round the text's box: letters may lean out of it
_SEEN = 2  # px two texts must share to be seen touching


class _Alone(RendererAgg):
    """A canvas that holds one text of a figure ``height`` px high: the part from ``(x, top)``."""

    def __init__(self, w: int, h: int, dpi: float, x: int, top: int, size: tuple[int, int]) -> None:
        super().__init__(w, h, dpi)  # type: ignore[no-untyped-call]
        self._x, self._top, self._size = x, top, size

    def get_canvas_width_height(self) -> tuple[int, int]:
        return self._size

    def draw_text(self, gc: Any, x: float, y: float, *args: Any, **kwargs: Any) -> None:
        x, y = x - self._x, y - self._top
        super().draw_text(gc, x, y, *args, **kwargs)  # type: ignore[no-untyped-call]


class Ink:
    """The ink of the texts of ``fig``, each drawn once when it is first asked for."""

    def __init__(self, fig: Any) -> None:
        self._dpi = float(fig.dpi)
        self._w, self._h = float(fig.bbox.width), float(fig.bbox.height)
        self._held: dict[int, tuple[Any, int, int, NDArray[np.bool_]]] = {}

    def _place(self, box: Box) -> tuple[int, int, int, int]:
        """``(left, top, width, height)`` of the canvas for a text whose box is ``box``."""
        left, top = int(box[0]) - _AIR, int(self._h - box[3]) - _AIR
        w, h = int(box[2] - box[0]) + 2 * _AIR + 2, int(box[3] - box[1]) + 2 * _AIR + 2
        return left, top, w, h

    def _span(self, text: Any, box: Box) -> tuple[int, int, int, int]:
        """:meth:`_place`, or where ``text`` has been drawn."""
        if (held := self._held.get(id(text))) is None:
            return self._place(box)
        return held[1], held[2], held[3].shape[1], held[3].shape[0]

    def of(self, text: Any, box: Box) -> tuple[int, int, NDArray[np.bool_]]:
        """``(left, top, mask)`` of ``text``, whose box is ``box``: in px from the page's top."""
        if id(text) not in self._held:
            left, top, w, h = self._place(box)
            alone = copy.copy(text)
            alone.stale_callback = None
            alone._bbox_patch, alone._path_effects = None, []
            alone.set_clip_on(False)
            alone.set_alpha(1.0)
            canvas = _Alone(w, h, self._dpi, left, top, (int(self._w), int(self._h)))
            Text.draw(alone, canvas)
            pixels = canvas.buffer_rgba()  # type: ignore[no-untyped-call]
            mask = np.asarray(pixels)[..., 3] > _DARK
            self._held[id(text)] = (text, left, top, mask)
        return self._held[id(text)][1:]

    def touch(self, a: Any, box_a: Box, b: Any, box_b: Box) -> bool:
        """Whether letters of ``a`` lie on letters of ``b`` or against them (less than 1 px)."""
        ax, ay, aw, ah = self._span(a, box_a)
        bx, by, bw, bh = self._span(b, box_b)
        if ax + aw <= bx or bx + bw <= ax or ay + ah <= by or by + bh <= ay:
            return False  # most texts are far apart: neither needs to be drawn
        ax, ay, one = self.of(a, box_a)
        bx, by, two = self.of(b, box_b)
        x0, y0 = max(ax, bx), max(ay, by)
        x1 = min(ax + one.shape[1], bx + two.shape[1])
        y1 = min(ay + one.shape[0], by + two.shape[0])
        fat = one.copy()
        fat[1:] |= one[:-1]
        fat[:-1] |= one[1:]
        fat[:, 1:] |= one[:, :-1]
        fat[:, :-1] |= one[:, 1:]
        both = fat[y0 - ay : y1 - ay, x0 - ax : x1 - ax] & two[y0 - by : y1 - by, x0 - bx : x1 - bx]
        return int(both.sum()) >= _SEEN

    def on(self, text: Any, box: Box, area: Box) -> bool:
        """Whether letters of ``text`` lie in ``area``."""
        apart = box[2] <= area[0] or area[2] <= box[0] or box[3] <= area[1] or area[3] <= box[1]
        return not apart and self.within(text, box, area) >= _SEEN

    def off_page(self, text: Any, box: Box) -> bool:
        """Whether letters of ``text`` are cut by the page's edge."""
        if box[0] >= 0 and box[1] >= 0 and box[2] <= self._w and box[3] <= self._h:
            return False
        whole = int(self.of(text, box)[2].sum())
        return whole - self.within(text, box, (0.0, 0.0, self._w, self._h)) >= _SEEN

    def within(self, text: Any, box: Box, area: Box) -> int:
        """How many pixels of the letters of ``text`` lie in ``area``."""
        left, top, mask = self.of(text, box)
        x0, x1 = (max(0, int(np.ceil(v)) - left) for v in (area[0], area[2]))
        y0, y1 = (max(0, int(np.ceil(self._h - v)) - top) for v in (area[3], area[1]))
        return int(mask[y0:y1, x0:x1].sum())
