"""The face every exported legend gets by default: see-through, with its frame and text opaque.

A legend over the plot area used to carry a near-solid paper face (matplotlib's 0.8 ``framealpha``,
the fit's 0.82, ``framealpha=1.0`` on two statistics legends) that washed out or hid a curve under
it. The owner's decision (2026-12-14) is one rule for all of them: the face is the paper colour at
:data:`FACE_ALPHA` (about 80 % clear), the border and the text stay fully opaque.

matplotlib's ``framealpha`` fades the face AND the border together, so the rule is not that
keyword: :func:`see_through_legends` sets the face colour's own alpha and clears the patch's alpha.
It runs once, on the real figure, in ``figure_render.savefig_bytes`` -- the one place every
renderer's legends (the main axes, a second axis, a broken axis, an extra legend of
``figure_legend_more``, a page's panels, a statistics plot) pass through before they are written.

A legend with a face of its own is left alone: the user's or an import's background colour and
opacity (``figure_legend_look.style_look`` marks it ``_qz_own_face``), including a stated
"no fill" (``bg_alpha`` 0). A legend whose frame is off draws no face and stays so.
Pure layer.
"""

from __future__ import annotations

from typing import Any

from matplotlib.colors import to_rgba
from matplotlib.figure import Figure
from matplotlib.legend import Legend

__all__ = ["FACE_ALPHA", "see_through_legends", "set_face"]

FACE_ALPHA = 0.2  # opacity of a legend's automatic face; its border and text are always 1.0


def set_face(frame: Any, rgb_source: Any, alpha: float = FACE_ALPHA) -> None:
    """Give a legend ``frame`` the colour ``rgb_source`` at ``alpha``, its border opaque.

    The patch's own alpha is cleared (it would fade the border with the face); a border that is
    off (``"none"``) stays off. Idempotent: the alpha is set, never multiplied."""
    r, g, b, _ = to_rgba(rgb_source)
    edge = to_rgba(frame.get_edgecolor())
    frame.set_alpha(None)
    frame.set_facecolor((r, g, b, alpha))
    if edge[3] > 0:
        frame.set_edgecolor((edge[0], edge[1], edge[2], 1.0))


def _legends(fig: Figure) -> list[Legend]:
    found: list[Legend] = [lg for lg in fig.legends if isinstance(lg, Legend)]
    for ax in fig.axes:
        found.extend(a for a in ax.get_children() if isinstance(a, Legend))
    return found


def see_through_legends(fig: Figure) -> int:
    """Give every drawn legend with an automatic face the see-through face; returns how many."""
    n = 0
    for legend in _legends(fig):
        if getattr(legend, "_qz_own_face", False) or not legend.get_frame_on():
            continue
        frame = legend.get_frame()
        set_face(frame, frame.get_facecolor())
        n += 1
    return n
