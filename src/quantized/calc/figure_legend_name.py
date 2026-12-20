"""A curve's name in the legend when it starts with an underscore (``_raw``).

matplotlib leaves every artist whose label starts with ``_`` out of the legend: its own sign for
"no name". A worksheet column or a typed legend name may start with one, and that curve then stood
in the export without a name, though the canvas lists it. The data curves are marked where they are
tagged (``figure_legend_order.tag_series_slots``), and every legend prints the name as typed. Pure
layer.
"""

from __future__ import annotations

import re
from typing import Any

__all__ = ["keep_name", "legend_name", "listed", "name_kept", "plain_legend"]

_MARK = "\u200b"  # zero width space: the label no longer starts with an underscore
# matplotlib's own names and the renderers' own
_PRIVATE = re.compile(r"_(nolegend_|child\d+|container\d+)\Z")


def keep_name(artist: Any) -> None:
    """Make a legend list ``artist`` although its name starts with an underscore."""
    name = str(artist.get_label() or "")
    if name.startswith("_") and not _PRIVATE.match(name):
        artist.set_label(_MARK + name)


def name_kept(artist: Any) -> bool:
    return str(artist.get_label() or "").startswith(_MARK + "_")


def legend_name(artist: Any) -> str:
    """The name of ``artist`` as typed."""
    return str(artist.get_label()).removeprefix(_MARK)


def listed(ax: Any) -> tuple[list[Any], list[str]]:
    """``ax.get_legend_handles_labels()`` with every curve, area and bar series, under its name as
    typed. matplotlib draws names it is given, so these need no mark."""
    for artist in (*ax.lines, *ax.collections, *ax.containers):
        keep_name(artist)
    handles, names = ax.get_legend_handles_labels()
    return handles, [str(n).removeprefix(_MARK) for n in names]


def plain_legend(ax: Any, **kw: Any) -> Any:
    """``ax.legend(**kw)`` with every curve, area and bar series listed under its name as typed."""
    for artist in (*ax.lines, *ax.collections, *ax.containers):
        keep_name(artist)
    legend = ax.legend(**kw)
    for text in legend.get_texts():
        if text.get_text().startswith(_MARK):
            text.set_text(text.get_text().removeprefix(_MARK))
    return legend
