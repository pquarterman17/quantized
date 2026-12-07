"""Colour bars of a figure with secondary axes (wave 53: colour by column beside a Y2).

A bar made with ``fig.colorbar(ax=...)`` takes its room from ONE axes, so beside a twin it lies
on the twin's tick labels and title. A figure with a second (or third ...) Y axis DEFERS its bars:
:func:`add_bar` records them, and :func:`place_deferred_bars` (called by
``figure_layout.apply_figure_layout`` once the layout is final) narrows every axes together and puts
the bars right of everything the axes draw, each with room for its tick labels and title. Curves
with the same scale share one bar, as the screen's key does. A figure that never called
:func:`defer_bars` draws its bars exactly as before.

Pure layer: mutates the passed matplotlib Figure.
"""

from __future__ import annotations

from typing import Any

import numpy as np

__all__ = ["add_bar", "bar_title", "defer_bars", "place_deferred_bars"]

_ATTR = "_qz_deferred_bars"
BAR_IN = 0.18  # the bar's own thickness, inches
UNIT_IN = 0.95  # room for one bar with its tick labels and title, inches
GAP_IN = 0.12  # between the last axis decoration and the first bar, inches


def bar_title(spec: Any) -> str:
    """The title of a series' colour bar: the scale's own title, else the colour column's name and
    unit (``color_bar_title``, set where the column is resolved), else none."""
    return str(spec.get("colorbar_label") or spec.get("color_bar_title") or "")


def defer_bars(fig: Any) -> None:
    """From now on the bars of ``fig`` wait for :func:`place_deferred_bars`."""
    fig.__dict__[_ATTR] = []


def _key(mappable: Any, kwargs: dict[str, Any]) -> tuple[Any, ...]:
    ramp = np.asarray(mappable.cmap(np.linspace(0.0, 1.0, 9))).round(4)
    norm = mappable.norm
    lim = (float(norm.vmin), float(norm.vmax))
    return (ramp.tobytes(), *lim, kwargs.get("label"), kwargs.get("extend"))


def add_bar(fig: Any, ax: Any, mappable: Any, **kwargs: Any) -> None:
    """``fig.colorbar(mappable, ax=ax, **kwargs)``; with secondary axes, a bar kept for later."""
    waiting: list[tuple[Any, dict[str, Any]]] | None = getattr(fig, _ATTR, None)
    if waiting is None:
        fig.colorbar(mappable, ax=ax, **kwargs)
    elif all(_key(m, k) != _key(mappable, kwargs) for m, k in waiting):
        waiting.append((mappable, kwargs))


def place_deferred_bars(fig: Any) -> None:
    """Narrow the axes by the room the waiting bars need; draw the bars right of the decorations."""
    waiting: list[tuple[Any, dict[str, Any]]] = getattr(fig, _ATTR, None) or []
    fig.__dict__.pop(_ATTR, None)
    if not waiting or not fig.axes:
        return
    ax = fig.axes[0]
    width_in, _ = fig.get_size_inches()
    unit = UNIT_IN / width_in
    pos = ax.get_position()
    # Axes.set_position moves the twins of ax with it: every axis stays aligned.
    ax.set_position((pos.x0, pos.y0, max(pos.width - unit * len(waiting), 0.1), pos.height))
    renderer = fig.canvas.get_renderer()
    inv = fig.transFigure.inverted()
    right = max(a.get_tightbbox(renderer).transformed(inv).x1 for a in fig.axes)
    for k, (mappable, kwargs) in enumerate(waiting):
        x0 = right + GAP_IN / width_in + k * unit
        cax = fig.add_axes((x0, pos.y0, BAR_IN / width_in, pos.height))
        fig.colorbar(mappable, cax=cax, **kwargs)
