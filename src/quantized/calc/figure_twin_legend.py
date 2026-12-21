"""Legends above every axes of a figure with secondary axes (wave 53).

A twin axes is drawn over the primary one, so a legend that belongs to the primary axes (the series
legend, the size key) was painted OVER by the curves of the second and third Y axes. The legends
keep their owner (every consumer reads ``ax.get_legend()``); :func:`raise_legends` only changes WHEN
they are drawn: a relay artist on the topmost axes draws each legend after every curve. The "best"
placement used to look at the owner's curves alone; it now looks at the curves of all the axes.

A figure with no second axis never reaches this module and is drawn exactly as before.

Pure layer: mutates the passed matplotlib axes.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = ["raise_legends"]

_RELAYED = "_qz_relayed"


def raise_legends(axes: Sequence[Any]) -> None:
    """Draw every legend of ``axes`` above the curves of all of them (``axes`` in drawing order)."""
    if len(axes) < 2:
        return
    with heavy_imports("matplotlib.artist", "matplotlib.legend"):
        from matplotlib.artist import Artist
        from matplotlib.legend import Legend

    top = axes[-1]

    class _Relay(Artist):
        def __init__(self, legend: Any, draw: Any) -> None:
            super().__init__()
            self._legend, self._draw = legend, draw
            self.set_zorder(1e6)  # over the top axes' own curves, bars and shades

        def draw(self, renderer: Any) -> None:
            if self._legend.get_visible():
                self._draw(renderer)

    def merged(legend: Any) -> Any:
        own = legend.parent
        single = getattr(Legend, "_auto_legend_data")  # noqa: B009 - matplotlib's per-axes collector

        def collect(renderer: Any) -> tuple[list[Any], list[Any], list[Any]]:
            boxes: list[Any] = []
            lines: list[Any] = []
            offsets: list[Any] = []
            try:
                for ax in axes:
                    legend.parent = ax
                    b, ln, off = single(legend, renderer)
                    boxes += b
                    lines += ln
                    offsets += off
            finally:
                legend.parent = own
            return boxes, lines, offsets

        return collect

    for ax in axes[:-1]:
        found = [ax.get_legend(), *(a for a in ax.artists if isinstance(a, Legend))]
        for legend in found:
            if legend is None or getattr(legend, _RELAYED, False):
                continue
            setattr(legend, _RELAYED, True)
            leg: Any = legend  # matplotlib's Legend stubs know neither attribute set here
            leg._auto_legend_data = merged(legend)  # noqa: SLF001
            original = legend.draw
            leg.draw = lambda renderer: None  # the relay draws it
            relay = _Relay(legend, original)
            relay.set_figure(ax.figure)
            relay.set_in_layout(False)
            top.add_artist(relay)
