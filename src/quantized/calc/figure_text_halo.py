"""A paper-coloured halo under text, drawn as a copy so the text itself stays text.

``withStroke`` on a Text turns that text into outlines in SVG and PDF, which breaks the export's
guarantee that text stays editable (``figure_render.BASE_RC``: ``svg.fonttype none``,
``pdf.fonttype 42``). The halo is drawn by a separate artist instead: just before the real text it
draws the same text object (same place, font, alignment, transform) in the paper colour with the
stroke, then puts the text's own colour and effects back. The real text is drawn as before, a plain
``<text>``; only the halo is paths. Pure layer.
"""

from __future__ import annotations

import functools
from collections.abc import Callable
from typing import Any

from quantized.calc.figure_halo_holes import set_holes
from quantized.heavy_import import heavy_imports

__all__ = ["add_halo", "halo_run"]

_BELOW = 0.001  # the halo's zorder lies this far under the text it belongs to


def _stroke(paper: Any, width_pt: float) -> Any:
    with heavy_imports("matplotlib.patheffects"):
        from matplotlib.patheffects import withStroke
    return withStroke(linewidth=width_pt, foreground=paper)


@functools.cache
def _halo_class() -> type:
    """The artist class, built on first use so that importing this module imports no matplotlib."""
    with heavy_imports("matplotlib.artist"):
        from matplotlib.artist import Artist

    class _Halo(Artist):
        def __init__(
            self,
            targets: Callable[[Any], list[Any]],
            paper: Any,
            width_pt: float,
            axis: Any = None,
            keep: Callable[[Any], list[Any]] | None = None,
        ) -> None:
            super().__init__()
            self._targets, self._paper, self._axis, self._keep = targets, paper, axis, keep
            self._effect = _stroke(paper, width_pt)
            self.set_in_layout(False)  # it adds no extent of its own
            self.set_clip_on(False)

        def draw(self, renderer: Any) -> None:
            if not self.get_visible():
                return
            if self._axis is not None:
                # the tick labels are laid out when their axis asks
                self._axis.get_tightbbox(renderer)
            for t in self._targets(renderer):
                if not t.get_visible() or not t.get_text().strip():
                    continue
                colour, effects = t.get_color(), t.get_path_effects()
                t.set_color(self._paper)
                t.set_path_effects([self._effect])
                # what the halo must not hide is cut out of it: each is drawn once, by its owner
                restore = None
                if self._keep is not None:
                    restore = set_holes(t, self._keep(renderer), renderer)
                try:
                    t.draw(renderer)
                finally:
                    t.set_color(colour)
                    t.set_path_effects(effects)
                    if restore is not None:
                        restore()

    return _Halo


def add_halo(
    ax: Any,
    targets: Callable[[Any], list[Any]],
    paper: Any,
    width_pt: float,
    zorder: float,
    axis: Any = None,
    keep: Callable[[Any], list[Any]] | None = None,
) -> None:
    """Add a halo artist to ``ax`` drawing every text ``targets(renderer)`` returns just before
    the texts themselves (``zorder`` is the texts' own). ``axis``: the axis whose tick labels they
    are, laid out first. ``keep(renderer)``: artists (tick marks and numbers) the halo must not
    hide; it is clipped round them."""
    halo = _halo_class()(targets, paper, width_pt, axis, keep)
    halo.set_zorder(zorder - _BELOW)
    ax.add_artist(halo)
    halo.set_clip_path(None)


def halo_run(child: Any, paper: Any, width_pt: float, renderer: Any) -> None:
    """Draw ``child`` (one run of a rich note, already placed) as its own halo, before the run."""
    colour, effects = child.get_color(), child.get_path_effects()
    child.set_color(paper)
    child.set_path_effects([_stroke(paper, width_pt)])
    try:
        child.draw(renderer)
    finally:
        child.set_color(colour)
        child.set_path_effects(effects)
